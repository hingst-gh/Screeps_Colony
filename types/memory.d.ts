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

type Role = "pioneer" | "miner" | "hauler" | "builder" | "upgrader" | "excessUpgrader" | "defender" | "remoteMiner" | "remoteHauler" | "reserver" | "claimer" | "guard" | "scout" | "mineralMiner" | "keeper" | "depositMiner" | "siege" | "hunter" | "lairDigger" | "fort" | BankBodyKind | "idle";

// One job a creep is carrying out. Written by a process, performed by the
// creep runner, deleted when finished.
interface TaskMemory {
  t: "harvest" | "mine" | "pickup" | "withdraw" | "transfer" | "build" | "repair" | "upgrade" | "park" | "attack" | "flee" | "travel" | "drop" | "reserve" | "claim";
  id: string; // the game object the task is about ("" for "park", "travel" and "drop")
  room?: string; // for "travel": the room to walk to; for "drop": the room of the tile
  x?: number; // for "mine" and "upgrade": the tile to stand on; for "park": the tile to wait near; for "repair": the tile to mend a rampart under fire from
  y?: number;
  n?: number; // for "harvest": ticks spent unable to reach a free tile beside the source; for "withdraw" and "transfer": the most energy to move (a link beside storage)
  er?: string; // for "travel" through a room on the way: that room, and the tile of its edge to leave by
  ex?: number;
  ey?: number;
  ir?: string; // for "travel": the room it was last carried into, and the edge tile it came in by
  ix?: number;
  iy?: number;
  ip?: string; // for "travel": the room it was in before that one
  sa?: number; // for "travel": where it stood (x * 50 + y) when it last got on, and since which tick
  st?: number;
  ic?: string; // for "travel": the room in which the way onward was checked after coming in
  dr?: string; // for "travel": the neighbouring room it walks round through, because the goal tile cannot be reached from where it came in
  dx?: number; // the edge tile of that room that carries it back into the goal room
  dy?: number;
  dl?: boolean; // it has left the goal room on that way round
  dt?: number; // the tick the way round was started
  by?: string; // label of the process that gave the task
  why?: string; // its reason, shown by why(creepName)
}

interface CreepMemory {
  colony?: string; // the owned room this creep works for
  role?: Role;
  req?: string; // the spawn request this creep fills (see SpawnRequest.key)
  src?: string; // miners, remote miners and remote haulers: the source they work
  out?: string; // remote miners and haulers: the outpost room that source is in; reservers and claimers: their room
  from?: string; // creeps made for another colony: the colony whose spawn made them
  loaded?: boolean; // a settler that has been sent to fill up at its parent's storage before leaving
  gone?: string; // set when the bot itself removes the creep, e.g. "made way"
  rest?: number; // remote miners: tick before which it does not put another load into building its container
  at?: { x: number; y: number }; // standard upgraders: the tile it stands on
  feed?: string; // a standard upgrader past the links' limit: id of the container by the controller it is fed from
  idle?: number; // remote crew: the tick since which it has had no source to work
  retired?: boolean; // remote haulers: too old for another round trip, so staying home
  fled?: boolean; // remote crew: it left its source for armed enemies and has not gone back yet
  chase?: { id: string; t: number; h: number; r?: number }; // guards with ATTACK: the target it has not got beside, since when, and its own hits then
  reach?: { id: string; ok: boolean; t: number }; // guards: whether the target can be walked to inside the room, and when that was looked at
  waited?: number; // remote haulers: ticks spent beside the source holding part of a load
  had?: number; // remote haulers: energy carried last tick, to count what they hand in
  lapAt?: number; // remote haulers: the tick it last emptied at home, to measure a round trip
  dep?: { id: string; room: string; x: number; y: number; n: number }; // deposit harvesters: the deposit they work, and its distance in rooms
  job?: { f: string; t: string; r: string; n: number }; // keepers: the move in hand (from, to, resource, amount)
  siege?: string; // siege creeps: the room they are sent against
  boosted?: boolean; // siege creeps: the labs are done with it
  task?: TaskMemory;
}

// A standing wish for creeps of one kind, renewed by the process that needs them.
// Siege bodies: wrecker, healer or ranged fighter, and the boost tier (1 to
// 3) they are shaped for; none for an unboosted body (siege/Arsenal.ts).
type SiegeBodyKind = `siege${"Wrecker" | "Healer" | "Ranged"}${"" | "1" | "2" | "3"}` | "siegeRaid" | "siegeBlock" | `siegeBounce_${number}_${number}_${number}`; // bounce: TOUGH, HEAL and MOVE counts, chosen by siege/Attrition.ts

// Source Keeper rooms: the hunter that kills keepers, named for the lairs
// it keeps clear, and the miner, named for the ticks of each refill it
// stands clear (keepers/KeeperPlan.ts).
type KeeperBodyKind = `hunter_${number}` | `lairMiner_${number}`;

interface SpawnRequest {
  key: string; // "hauler", or "miner:<sourceId>"
  role: Role;
  kind: "worker" | "mason" | "miner" | "linkMiner" | "hauler" | "smallHauler" | "roadHauler" | "upgrader" | "defender" | "archer" | "remoteMiner" | "reservedMiner" | "reserver" | "claimer" | "guard" | "medic" | "scout" | "mineralMiner" | "keeper" | "depositMiner" | KeeperBodyKind | BankBodyKind | SiegeBodyKind; // which body recipe
  want: number; // how many should be alive
  for?: string; // the colony the creep will belong to, when it is made for another room (settlers)
  priority: number;
  memory?: CreepMemory;
  max?: number; // the most energy its body may cost, when a smaller body than the room could make is wanted
  tough?: number; // TOUGH parts in front of the body, each with a MOVE behind, paid out of max
  order?: "split"; // half the weapons in front of the MOVE parts, half behind (Bodies.split)
  heal?: number; // HEAL parts at the back of the body, each with a MOVE, paid out of max
  lead?: number; // ticks before death at which one of its creeps stops counting (default: worked out from its body)
  fullOnly?: boolean; // never settle for a smaller body, however long the wait
  by: string; // label of the requesting process
  reason: string;
  tick: number; // last renewed
}

// One attack on an Invader stronghold: the squad, where it stands and
// how far it has come.
interface FortJobMemory {
  room: string;
  x: number; // the core
  y: number;
  level: number;
  until?: number; // the tick the stronghold collapses by itself
  phase: "gather" | "march" | "fight" | "loot" | "over";
  since: number;
  tier: number; // boost tier of the squad
  shooters: number;
  healers: number;
  stage: string; // the room next door where the squad meets and mends
  walk: number; // ticks from the spawn
  form?: { s: Array<[number, number]>; h: Array<[number, number]> }; // the tiles its shooters and healers stand on
  retreats: number; // times it pulled back to mend
  back?: boolean; // it is pulled back now
  cost: number; // energy of the squad
  why: string;
}

// The creeps of a power bank crew: both a role and a body recipe.
type BankBodyKind = "bankAttacker" | "bankHealer" | "bankHauler";

// One power bank being broken and carried home.
interface BankJobMemory {
  room: string;
  x: number;
  y: number;
  rooms: number; // distance in rooms
  power: number;
  until: number; // the tick the bank decays
  pairs: number; // attacker and healer pairs hitting at once
  haulers: number;
  hits: number; // the bank's hits at the last look
  since: number;
  phase: "break" | "carry" | "over";
  seen?: number; // tick of the last look at the bank
  why?: string; // why it ended
}

interface ColonyMemory {
  // Squads this colony plans and a sister colony makes part of: the
  // sister, her part, the whole squad's size, and the tick the squad
  // stood complete (from which both parts time their leaving).
  guardShare?: { [room: string]: { to: string; at: number; since: number; go?: number; want: number; sig: string; mix: { guard: number; defender: number; archer: number; medic: number }; forms: { [kind: string]: { sets: number; tough: number; order?: "split"; heal?: number } } } };
  guardHelp?: { [room: string]: number }; // rooms with Invaders this colony cannot clear by itself, and the tick it last said so
  stage: number;
  stageSince: number;
  spawn: { [key: string]: SpawnRequest };
  threat: number; // hostiles the bot may fire on, seen last check
  fort?: FortJobMemory; // the Invader stronghold this colony is attacking (processes/colony/StrongholdProcess.ts)
  bank?: BankJobMemory; // the power bank this colony is breaking (processes/colony/BankProcess.ts)
  minersSent?: Record<string, number>; // young colony: sources whose miner the parent sends, with the tick Expansion last said so
  reserveFrom?: { v: number; t: number; now?: number; at?: number }; // quiet times: the storage level kept back from upgrading started at v on tick t and rises from there
  siege?: number; // an enemy force able to do damage is counted as present (seen here or next door lately); holds until this tick
  war?: number; // tick of the last check that found a hostile player who has attacked this room
  raise?: boolean; // at war: storage holds the defence stock, so walls may be raised past the usual goal
  brace?: boolean; // in peace: the room is open to every player (or soon) and storage has energy to spare, so walls go to the higher goal
  pace?: { at: number; sum: number; by: number; n?: number; low?: boolean }; // in peace: the schedule on which the rampart line rises to its goal before the room opens (WallPace); low while it is behind
  wallLow?: boolean; // at war: some rampart is still under the war goal, so upgrading waits
  spend?: boolean; // at war: storage holds enough above the defence stock for upgrading
  outposts?: OutpostMemory;
  hub?: HubMemory;
  // The rampart line: tiles as x*50+y, when planned, at which level.
  // v: the way it was planned, og: the miners' tiles it was planned for.
  // n: a new line being raised; t stays the line until n stands as strong.
  // o: ramparts besides the line, over miners and road tiles within range of fire.
  // r: ramparts given up, no longer mended.
  wall?: { t: number[]; at: number; level: number; v?: number; og?: string; n?: number[]; o?: number[]; r?: number[]; b?: number[]; ba?: number };
  core?: { lx: number; ly: number; tx?: number; ty?: number }; // tiles beside storage: its link, and the terminal to come
  clink?: { x: number; y: number; d: number; ok: boolean }; // the controller's link: tile, steps from storage, worth building
  slinks?: { [sourceId: string]: { x: number; y: number; d: number; ok: boolean } }; // a link beside a source's digging tile: tile, steps from storage, worth building
  ledger?: LedgerMemory;
  share?: { r: string; n: number; to: string; at: number; why: string }; // a send to another of our rooms waiting at the terminal: resource, amount, room, since when
  labs?: { x: number; y: number; r?: [string, string, string] }; // the lab block's top-left tile, and what the labs make: reagent, reagent, product
  nuke?: { land: number; need: { [tile: number]: number }; left: number }; // nukes on their way: first landing tick, rampart hits needed per tile (x*50+y), hits still to add
  prep?: { need: { [compound: string]: number }; until: number }; // compounds a squad will ask for, loaded into labs ahead of its creeps, and the tick the hold lapses
  standby?: { [compound: string]: number }; // on alert: defence compounds kept loaded in labs before any defender asks
  boosts?: { [creep: string]: { at: number; need: { [compound: string]: number }; done?: string[] } }; // creeps waiting for a boost: since when, compound amounts, which are applied
}

// The colony's books on its spawn (see src/colony/SpawnLedger.ts).
interface LedgerMemory {
  now: LedgerPeriod; // the running period
  past: LedgerPeriod[]; // closed periods, oldest first
}

interface LedgerPeriod {
  start: number; // tick it began
  end?: number; // tick it was closed
  home: number; // energy dug from the colony's own sources
  jobs: { [job: string]: LedgerJob };
}

interface LedgerJob {
  n: number; // creeps started
  t: number; // spawn ticks they took
  e: number; // energy they cost
  got: number; // energy the job brought to the colony's room
}

// The colony's drop-off point. Storage is planned at (sx, sy); until it
// can be built, a container at (x, y) beside that tile takes deliveries.
interface HubMemory {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

// A source in a neighbouring room that this colony harvests.
interface RemoteSourceMemory {
  room: string;
  id: string;
  x: number;
  y: number;
  spots: number; // free tiles beside it
  capacity: number; // energy it holds each refill
  distance: number; // estimated tiles from the colony's spawn
  haulers: number; // haulers kept on it, besides its one miner
  hmax?: number; // the most energy the body of its hauler beside the road hauler may cost: a small one for what the road hauler leaves behind
  ratio: number; // ongoing return: energy expected home in a miner's life, divided by crew cost plus upkeep
  road?: RemoteRoadMemory;
  swamp?: number; // tiles of its route that are swamp with no road on them
  shared?: string; // another player digs at it too; capacity above is then our share
  via?: string[]; // rooms its crew walks through on the way, for a source further off than next door
}

// What the bot worked out about a road to one remote source.
interface RemoteRoadMemory {
  ok: boolean; // wanted: the ongoing return does not drop with the road, or it was already started
  kept?: boolean; // building has begun, so it is finished and kept while the source is worked
  with: number; // the return with the road
  left: number; // energy still needed to finish building it
  payback?: number; // ticks for the road's gain to repay what is left to build; none without a gain
  build?: boolean; // this is the road being built now
}

interface OutpostMemory {
  wanted: number; // how many remote sources the colony is looking for
  sources: RemoteSourceMemory[];
  reserve?: { [room: string]: ReserveMemory }; // rooms with worked sources, and whether reserving them pays
  near?: { [sourceId: string]: number }; // tiles to each source that would pay from here, for our other colonies to compare
}

// Whether reserving an outpost room pays, and what the reserver needs to know.
interface ReserveMemory {
  stand?: boolean; // one CLAIM part: a reserver stands there the whole time
  at?: number; // the tick it was decided to reserve the room (the decision stands for a while)
  ok: boolean; // the extra energy is worth the extra cost
  ratio: number; // extra energy home divided by extra cost, one decimal
  need?: number; // the return asked for when this was judged (lower while the spawn has time to spare)
  why?: string; // when not ok for a reason other than the return
  x?: number; // the room's controller
  y?: number;
  distance: number; // tiles from the drop-off point to the controller
  cycle: number; // ticks of reservation one reserver adds
}

// What the bot last saw in a room it does not own.
interface RoomIntelMemory {
  at: number; // tick of the last look
  sources: Array<{ id: string; x: number; y: number; spots: number; capacity: number; o?: number; p?: string }>; // o, p: WORK parts another player has beside it, and who
  owner?: string; // player who owns the controller
  reserver?: string; // player (or "Invader") who has reserved it
  resv?: number; // ticks the reservation had left at that look
  ctrl?: { x: number; y: number }; // where its controller is
  lairs: number; // Source Keeper lairs
  core: boolean; // an Invader core or stronghold stands here
  coreLvl?: number; // its level: 0 is the weak kind that only reserves the room
  coreAt?: { x: number; y: number }; // where it stands
  coreDeploy?: number; // a stronghold still deploying: the tick its towers appear
  coreUntil?: number; // the tick it collapses by itself, when its timer was seen
  npc?: { n: number; attack: number; ranged: number; heal: number; hits: number; until?: number; u?: number[][] }; // armed Invader creeps at that look, the tick the last of them dies of age, and each one as [ATTACK, RANGED_ATTACK, HEAL, hits, hits held by boosted TOUGH, tenths of damage those let through]
  dnpc?: boolean; // the danger below came from Invader creeps only
  others: string[]; // other players whose creeps were there
  back?: number; // an ally attacked our creeps here: we stay out until this tick
  seen?: { [player: string]: number }; // tick each other player last had working creeps (WORK or CLAIM) there
  post?: { [player: string]: number }; // tick each league member last had fighting creeps there
  post0?: { [player: string]: number }; // tick that stay of theirs began: seen at look after look since then
  danger?: number; // avoid the room until this tick: armed enemies were seen
  arm?: { at: number; n: number; d: number; a: number; r: number; w: number; h: number; hp?: number }; // hostile players' fighting creeps seen there: tick, count, dangerous, ATTACK, RANGED, WORK, HEAL parts
  dep?: Array<{ id: string; x: number; y: number; type: string; cd: number; until: number }>; // deposits seen there
  lvl?: number; // controller level, when a player owns the room
  safe?: number; // safe mode runs until this tick
  down?: number; // tick of its controller's next downgrade, as seen at that look
  tw?: number; // towers standing
  sp?: number; // spawns standing
  en?: number; // energy in storage and terminal, in thousands
  min?: string; // the room's mineral
  pb?: { x: number; y: number; p: number; until: number; h?: number; s?: number; by?: string }; // a power bank: where, how much power, the tick it decays
  port?: boolean; // a portal stands here
}

// One change the scouts noticed between two looks at a room.
interface IntelChange {
  t: number; // tick
  r: string; // room
  w: string; // what changed, in words
}

interface HostileActRecord {
  tick: number;
  room: string;
  what: string;
}

// How a player's fighting creeps have behaved near ours (combat/Habits.ts).
interface HabitMemory {
  h?: number; // ticks they stood still
  c?: number; // ticks they came closer
  k?: number; // ticks they backed off while in reach
  f?: number; // times they ran while hurt
  fa?: number; // average share of health at which they ran
}

interface PlayerMemory {
  habit?: HabitMemory;
  weight?: number; // hostility as of tick `at`; it fades with time (conduct/Rules.ts)
  at?: number;
  acts: HostileActRecord[]; // the latest few, for players()
  ally?: boolean; // cooperative by the owner's command
  league?: boolean; // a league member, by the owner's command: an ally with passage, room agreements and patience for stray shots
  parked?: number; // last tick the owner was told about their armed group parked in a room of ours
  slips?: number; // hostile acts by an owner-named ally in the current window
  slipAt?: number; // tick that window began
  earned?: boolean; // cooperative through long peaceful contact
  once?: boolean; // was hostile at some point; this mark does not fade
  sworn?: boolean; // the owner marked them a declared enemy: war with them does not fade
  war?: number; // last tick they attacked, or brought a fighting force into, a room we owned
  peace?: number; // ticks seen in our rooms without a hostile act
  seen?: number; // last tick their creeps were seen in our rooms
  alerted?: number; // last tick the owner was told about their armed creeps
  hostileUntil?: number; // from the first version of the rules; converted on first use
}

// Ally gates (defense/Gates.ts).
interface GateMemory {
  open: { [rampartId: string]: number }; // ramparts made public for league creeps, with the tick a process last said each may be open
  mode?: "off" | "unarmed"; // the owner's switch (console: gates); absent means on
}

interface Memory {
  squads?: { [room: string]: { guard?: number; defender?: number; archer?: number; medic?: number; forms?: { [kind: string]: { sets: number; tough: number; heal?: number; order?: "split" } } } }; // a room's guard squad set by hand with squad()
  gates?: GateMemory;
  schema?: number;
  kernel?: KernelMemory;
  log?: LogMemory;
  colonies?: { [room: string]: ColonyMemory };
  players?: { [name: string]: PlayerMemory };
  intel?: { [room: string]: RoomIntelMemory };
  intelLog?: IntelChange[]; // the latest changes seen in other players' rooms (world/Intel.ts)
  expansion?: ExpansionMemory;
  shared?: string[]; // rooms outside the agreed ones that the league mines together with us: only a source their digger stands at is left to them (console: share, unshare)
  nogo?: string[]; // rooms the league keeps for itself: never claimed or harvested (console: nogo, unnogo)
  wanted?: { [room: string]: { at: number; why: string } }; // rooms outside the agreed list the bot would like, for the owner to ask the league about
  designated?: string[]; // rooms the owner has named for the bot to claim; their slots are kept for them (console: designate, undesignate)
  keepRooms?: number; // rooms of the account's limit the bot leaves unclaimed for the owner to decide (console: keepRooms; default EXPAND_ROOMS_KEPT)
  agreed?: string[]; // rooms the owner has agreed with allies that we may claim (console: agree, disagree)
  blockedWays?: Record<string, { t: number; by: string }>; // rooms where a traveller of ours was held up by another player's creep: tick and whose (movement/BlockedWay.ts)
  pockets?: Record<string, Array<{ s: "1" | "3" | "5" | "7"; a: number; b: number; t: number; o?: "1" | "3" | "5" | "7" }>>; // openings in a room's edge that lead into a closed pocket, for a creep bound for edge o (movement/Pockets.ts)
  pixels?: { made: number; last?: number; why?: string }; // pixels the bot made from spare CPU
  market?: { reserve?: number; noBuy?: boolean; earned?: number; spent?: number; fees?: number }; // the owner's market settings (console: market) and running totals in credits
  operators?: { [name: string]: { home?: string } }; // our power creeps and the room each works in (processes/empire/OperatorProcess.ts)
  powerFactories?: string[]; // rooms whose factory an operator may give a level, which it keeps for good (console: powerFactory)
  thrift?: { level: number; at: number; seen: number; bucket: number }; // what is given up while CPU is short (kernel/Thrift.ts)
  powerRooms?: string[]; // rooms where the owner lets operators switch power on (console: powerRoom)
  siege?: SiegeMemory; // rooms the owner has named for a siege (console: besiege, unsiege, sieges)
  walk?: "stock"; // the owner has switched walking back to the game's own moveTo (console: walking)
}

// What the empire is doing about new rooms (see ExpansionProcess).
interface ExpansionMemory {
  looking: boolean;
    // scouts look two rooms out for a room to claim
    since?: number; // tick the search for a room began
  blocked?: number; // the game refused a claim: nothing sought before this tick
  target?: { room: string; parent: string; since: number; score: number };
  avoid?: { [room: string]: number }; // rooms not to try again before this tick
  hold?: { [room: string]: number }; // young colonies under attack: nobody is sent before this tick
  holdSince?: { [room: string]: number }; // tick each such hold began
  claimed?: { [room: string]: number }; // tick each young colony was claimed: the oldest is settled first
}

// What a siege of one room is for; it says where the siege stops.
type SiegeGoal = "threat" | "claim" | "outposts" | "ally";

interface SiegeMemory {
  targets: { [room: string]: { goal: SiegeGoal; ally?: string; at: number; start?: number; nuke?: { at: number; x: number; y: number } } }; // ally: the league member we help there; at: tick it was named; start: the tick a joint siege begins, as agreed; nuke: where and when a nuke of ours lands there
  ops?: { [room: string]: SiegeOpMemory }; // what the bot is doing about each target (siege/SiegeProcess.ts)
}

// One siege in progress. `plan` and `brain` are the squad's way in and
// what it remembers between ticks (siege/SquadBrain.ts).
interface SiegeOpMemory {
  state: "scout" | "wait" | "gather" | "march" | "fight" | "attrit" | "raid" | "hold" | "leave";
  since: number; // tick this state began
  why: string; // the reason for it, for explain()
  home?: string; // the colony that makes the squad
  stage?: string; // the room where the squad meets before going in
  doors?: { [side: number]: { x: number; y: number } }; // per border (1 top, 3 right, 5 bottom, 7 left): the tile just inside the exit nearest on foot to the wall to break
  fallen?: number; // walls this siege has broken
  gap?: { x: number; y: number }; // where the last wall fell
  widening?: boolean; // the plan breaks the wall beside a gap; nobody goes through the gap meanwhile
  walled?: boolean; // the plan's first target is a wall or rampart, not a building standing open
  gaps?: { since: number; tiles: Array<{ x: number; y: number }> }; // every wall tile this fight has broken
    filed?: number; // count of fallen walls after which the squad went on in file, not gathered
    prep?: { since: number; at: number; held: boolean }; // a boosted squad's need was told to the labs: since when, last when, and whether they took it
    mustered?: number; // the count of fallen walls after which the squad last gathered inside the gap
  muster?: { fallen: number; at: number; safe?: boolean; form: { since: number; tiles: Array<{ x: number; y: number }>; who: { [creep: string]: number } } }; // gathering inside the gap, while it lasts
  noWalk?: { at: number; until: number; why: string }; // a wall fell and the walk to the next could not be healed: no squad goes in before `until`
  aims?: { [side: number]: { x: number; y: number } }; // per border: the wall its door was chosen for
  aim?: { x: number; y: number }; // the wall of the door the squad took: broken first on entering
  squad?: { w: number; h: number; r: number }; // wreckers, healers, ranged fighters wanted
  shoot?: boolean; // the squad shoots the wall down from a distance instead of breaking it at the wall
  arrived?: { since: number; at: number }; // when the first creep of this entry was inside (`since` names the entry)
  form?: { since: number; tiles: Array<{ x: number; y: number }>; who: { [creep: string]: number } }; // where each creep stands while the squad forms up inside (siege/FormUp.ts)
  cost?: number; // energy of one such squad
  spent: number; // energy of all siege creeps made so far
  seen: string[]; // names of creeps already counted in `spent`
  retry?: number; // "wait": tick to look again
  mended?: { at: number; hits: number }; // wall repair a tick measured by a squad standing at the wall (believed over the count of WORK parts)
  grew?: { n: number; at: number }; // while gathering: the squad's size and the tick it last changed
  rest?: string; // why the siege rests until it is called again (a squad that was paid for and never left home)
  unmet?: number; // squads in a row that never reached the room where they meet
  told?: string; // the last thing the owner was told, so it is said once
  tier?: number; // boost tier the squad is made for: 0 or absent for none
  attr?: { phase: "probe" | "run"; x: number; y: number; next: string; damage: number; towers: number; body: [number, number, number]; probe: number; passes: number; theirs0?: number; died?: number; life?: { [creep: string]: number }; theirs: number; last: { [creep: string]: number }; mark: number; markTheirs: number; onStation: number; arrived?: boolean }; // war of attrition: the exit tile bounced on, the room next door, the body in use, and what the towers have spent on it
  alone?: number; // tick since which no creep of the squad is in the target room while some wait next door
  raid?: { owner: string; rooms: string[]; short?: number; at?: string; quiet: { [room: string]: number }; avoid: { [room: string]: number }; theirs: number; last: { [creep: string]: { id: string; cost: number; room: string } }; hits: { [creep: string]: number }; counted: string[]; found: number; until?: number }; // outposts: the rooms looked at, where the raiders are, and what the owner has lost
  note?: string; // why the room itself cannot be taken, kept while its outposts are raided instead
  block?: { x: number; y: number; no?: boolean; until?: number; asked?: boolean }; // the tile next to the controller from which a CLAIM creep blocks safe mode; `no`: not worth it or not reachable; `until`: blocked up to this tick
  regroups?: number; // times this siege's squad pulled back to heal and went in again
  regroup?: boolean; // it is doing so now
  walk?: number; // ticks the scout took from the spawn to the target
  brought?: string; // joint siege: what the squad brings on top for the ally, in words
  faults?: number; // ticks in a row in which this siege's step threw an error
  mate?: { seen: number; last: number }; // joint siege: most ally creeps seen in the room at once, and when last
  incoming?: number[]; // landing ticks of nukes seen in flight there, anybody's
  formed?: number; // the fight (by its starting tick) whose first group has met inside the room
  mode?: "drain" | "break" | "attrition" | "raid"; // "drain": healers empty the towers first; "break": the towers are empty, the wreckers follow
  budget?: number; // energy this siege may cost in all
  entry?: { x: number; y: number }; // where the squad came into the room: its way out
  fed?: { last: number; at: number; then: number }; // "drain": energy in the towers last tick, and at an earlier tick to compare with
  noDrain?: { at: number; until: number; why: string }; // a drain was tried there and did nothing: not again before `until`
  noAttrit?: { at: number; until: number; why: string }; // wearing down from the border was tried and cost more than it took: not again before `until`
  met?: { at: number; force: number; armed: number; melee: number; shots: number; sortie: number; units: import("../src/combat/BattleSim").Unit[] }; // the strongest defenders met in a fight there
  quiet?: number; // "drain": ticks running without a hit on us; "hold": ticks with nothing of the owner's to stop
  plan?: import("../src/siege/SquadBrain").SquadPlan;
  brain?: import("../src/siege/SquadBrain").SquadState;
}
