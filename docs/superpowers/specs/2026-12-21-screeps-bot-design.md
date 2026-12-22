# Screeps colony bot: design

Date: 2026-12-21. Status: draft for the owner's approval.

## 1. Intent

Build a new Screeps bot from scratch for one player on the official world
(currently shard1, one room, GCL 4). It runs unattended. It grows a
multi-room empire, cooperates with players who cooperate, defends itself
well, and never strikes first.

The owner wants to understand and steer the bot. They will mostly describe
behavior they want or paste console output, and expect the behavior to be
added or explained. So the bot must always be able to say what it is doing
and why.

An existing bot (a 612 KB compiled bundle, part the owner's, part
downloaded) runs the live room today. It is a source of ideas only. No code
is ported. The live room was started only hours before this design, so
there is little to lose: the new bot goes onto the live room as soon as it
can run one (section 12), wipes the old bot's Memory, and lets the old
creeps die off or adopts them as generic workers.

## 2. Goals, non-goals, anti-goals

**Goals**

1. Scale from one room to many owned rooms. Each room moves through stages.
2. Each owned room (a "colony") can run entirely alone. Harvesting rooms
   ("outposts") are found, attached to a colony, and moved to another
   colony when that is better.
3. Colonies cooperate when they can, through haulers and contracts.
4. Conduct toward players follows the owner's rules (section 8).
5. Efficient, aggressive harvesting of Source Keeper rooms.
6. Strong defense and self-recovery with nobody watching.
7. Everything it does can be read from the console: a process tree and an
   `explain` command.
8. Source is separate TypeScript files, one class per file. It compiles to
   a single `main.js` for deployment.

**Non-goals (not now)**

- Raiding, sieging or nuking players' rooms.
- Power creeps, factories and commodity chains, multi-shard travel.
- Market trading beyond selling surplus and buying what a colony lacks.
- Porting the old bot or keeping its Memory format.

**Anti-goals (a failure even if it runs)**

- Harming a player who has not acted hostile.
- A colony stalling or dying because an empire-level process was skipped,
  crashed or was never started.
- Behavior the owner cannot get an explanation for from the console.
- Any paid service or dependency. Everything used is free and open source.

## 3. Constraints

- Official server rules: per-tick CPU limit and bucket, 2 MB Memory,
  global resets at any time (all in-heap state can vanish).
- The owner's account currently shows CPU 60 and allows 4 rooms.
- The owner chose to develop directly against the live official server,
  with automated tests as the safety net and the official web API for
  deployment and monitoring. No private server. A separate work stream
  owns the build, deploy and monitoring path; this design owns the bot.
- This document's repository, `hingst-gh/Screeps_Colony`, starts empty.

## 4. Approaches considered

- **A. Colonies under an empire.** Each owned room is a `Colony` object
  that owns its managers; a thin `Empire` object does cross-room work.
  Easiest to read file by file. Weaker CPU control: a colony's work is one
  lump that is hard to shed in pieces.
- **B. Operating-system style (chosen).** A kernel runs many small
  processes by priority inside a CPU budget. Each room is a tree of
  processes. Tightest CPU control, natural fault isolation, and a new
  behavior is usually one new process file. Harder to follow by reading
  code, since one room's logic spans many files.
- **C. Roles and global managers.** One manager per job looping over all
  rooms. Simplest, but rooms cannot run independently. Rejected.

The owner picked B after confirming that the bot can be read through
console tools and diagnosed from logs instead of by reading code. The
readability cost of B is paid down by section 10, and by keeping each
colony as one visible branch of the tree.

## 5. Architecture

### 5.1 File layout

```
src/
  main.ts                      exports loop; hands the tick to the Kernel
  kernel/
    Kernel.ts                  boot, run, shutdown of a tick
    Process.ts                 abstract base class for every process
    ProcessTable.ts            persistent record of processes
    ProcessRegistry.ts         maps a type name to its class
    Scheduler.ts               run order, CPU shedding, aging
    Profiler.ts                CPU per process, moving average
    MemoryStore.ts             schema version, migration, garbage collection
    Logger.ts                  levelled, tagged logging
    Explain.ts                 tree(), explain(), console commands
  processes/
    empire/
      EmpireProcess.ts         root; one ColonyProcess per owned room
      IntelProcess.ts          records what is seen in every visible room
      ScoutProcess.ts          keeps intel fresh around the empire
      OutpostAssignProcess.ts  attaches and shifts outposts
      ContractExchangeProcess.ts  matches surplus and need between colonies
      ExpansionProcess.ts      chooses and claims new rooms
      ConductProcess.ts        player stances and the rules in section 8
    colony/
      ColonyProcess.ts         one per owned room; starts the ones below
      StageProcess.ts          works out the colony's stage
      SpawnProcess.ts          the colony's spawn queue
      MiningProcess.ts         one per source
      HaulingProcess.ts        the colony's contract board and haulers
      BuildProcess.ts          construction and repair
      LayoutProcess.ts         plans where structures go
      UpgradeProcess.ts
      DefenseProcess.ts        towers, ramparts, defenders, safe mode
      MineralProcess.ts        from stage Established
      TerminalProcess.ts       from stage Established
    outpost/
      OutpostProcess.ts        one per attached harvesting room
      ReserveProcess.ts        keeps the reservation up
      KeeperRoomProcess.ts     Source Keeper rooms
  creeps/
    CreepRunner.ts             runs every creep's current task each tick
    Task.ts, tasks/*.ts        Harvest, Haul, Build, Upgrade, Attack, ...
    Bodies.ts                  body builder from an energy budget
  contracts/
    Contract.ts, ContractBoard.ts
  conduct/
    PlayerRecord.ts, HostileActs.ts, Stance.ts
  world/
    RoomSnapshot.ts            per-tick cached view of a room
    Pathing.ts                 path and cost-matrix cache
  config/
    Stages.ts                  what each stage runs and aims for
    Tuning.ts                  every tunable number
test/
docs/
```

### 5.2 Kernel and processes

- A **process** is a small class with one job: `run()` is called when the
  scheduler picks it. It has a pid, a type name, a parent pid, a priority,
  a human label (`Mining B`), and a small JSON state.
- The **process table** lives in `Memory.kernel`. Only pid, type, parent,
  priority, label, state, sleep-until and last-run tick are stored. After
  a global reset the kernel rebuilds process objects from the table using
  the registry. No process may rely on heap state surviving.
- Parents start and stop their children. `EmpireProcess` ensures one
  `ColonyProcess` per owned room; `ColonyProcess` ensures its children
  according to the colony's stage (section 6). Killing a process kills its
  subtree.
- A process can `sleep(n)` so periodic work costs nothing between runs.
- Each `run()` is wrapped in a try/catch. A crash is logged with the
  process label, counted, and the process runs again next time. A process
  that crashes repeatedly is restarted with a clean state by its parent,
  and the event is reported (section 10).

### 5.3 Scheduler

Carried over from the old bot and extended:

- Four priority tiers: critical, high, normal, low. Tiers are shed as the
  tick's CPU use passes thresholds (old bot: low above 55 %, normal above
  75 %, high above 95 % of the limit). The thresholds also tighten when the
  bucket is low and relax when it is full.
- Within a tier, processes run in order of how long they have waited, so a
  process that keeps being skipped ages upward and cannot starve.
- The profiler keeps a moving average of each process's CPU cost. The
  scheduler skips a process it predicts will not fit in what is left.
- Colony-critical work (spawn refill decisions, tower fire, creep task
  execution) is critical tier. Empire planning is normal or low.

### 5.4 Order of a tick

1. **Boot.** Memory check and migration; rebuild processes after a reset.
2. **Sense.** Build a `RoomSnapshot` for each visible room on first use
   (structures, creeps, hostiles, event log), cached for the tick.
3. **Decide.** The scheduler runs processes. Processes assign tasks to
   creeps and orders to structures. They do not move creeps themselves.
4. **Act.** `CreepRunner` runs every creep's current task. This is critical
   tier and always runs, so creeps keep working on their last orders even
   when deciding processes were skipped.
5. **Wrap up.** Stats, log flush, notifications.

### 5.5 Memory

- `Memory.kernel` process table. `Memory.colonies[room]` per-colony facts
  (stage, layout, outposts, contract board). `Memory.empire` cross-room
  facts. `Memory.players` conduct records. `Memory.creeps` tasks.
- Room intel for rooms the bot does not own goes to RawMemory segments to
  keep main Memory small. Segments must be requested a tick ahead and only
  10 can be active per tick, so intel is mirrored in the heap and processes
  read the mirror, never a segment directly. After a global reset, intel
  users wait until the mirror is loaded.
- Paths, cost matrices and snapshots are heap caches and are rebuilt on
  demand.
- Memory carries a schema version. `MemoryStore` migrates or resets
  sections when the version changes.

## 6. Colonies and stages

A colony is the subtree under one `ColonyProcess`. It reads only its own
Memory section plus an **inbox** that empire processes write to (outpost
assignments, exchange contracts, expansion duties). If nothing ever writes
to the inbox the colony still runs. This is how goal 2 is guaranteed, and
a test asserts it.

The stage is worked out from what the colony has actually built and
banked, not only from controller level, with a margin so it does not flip
back and forth. A damaged colony therefore falls to an earlier stage and
climbs again by itself.

| Stage | Entered when | What it runs and aims for |
|---|---|---|
| 1 Bootstrap | a spawn and nothing else | General-purpose pioneers harvest, fill the spawn, upgrade to level 2. |
| 2 Foundation | level 2, first extensions | Container mining with fixed miners, dedicated haulers and the contract board, extensions, roads, first tower. |
| 3 Developing | storage built | Storage as the hub, links, ramparts, first outposts, can sponsor a new colony. |
| 4 Established | terminal built | Mineral mining, terminal exchange, labs, Source Keeper outposts. |
| 5 Mature | level 8, full structures | Capped upgrading, maximum defense, exports surplus to other colonies. |

Two conditions overlay any stage: **Threatened** (hostiles present;
defense gets spawn and energy priority, civilians pull back) and
**Recovering** (key creeps or structures lost; spending is frozen except
on restoring mining, hauling and spawn refill).

`config/Stages.ts` is one table that states, per stage, which processes
run, target creep counts or formulas, and how many outposts are allowed.
Changing how a stage behaves means editing that table.

## 7. Outposts, contracts and cooperation between colonies

### 7.1 Outposts

**Changed by the owner, 2026-12-22:** remote harvesting starts before
storage, as early as stage 1, for a colony whose own room has too few
sources. The first version is built (change note 7): a colony aims for an
income counted in sources by stage and looks only at rooms next door.
Each remote source has one miner and haulers; a source is used only when
the energy expected home is at least 1.5 times the cost of the miner plus
its haulers (owner's rule). Haulers deliver to the colony's drop-off
point: the planned storage tile, served by a container beside it until
storage is built. Containers at remote sources, reservation, roads,
guards and shifting between colonies are additions to this arrangement.

- `IntelProcess` and `ScoutProcess` keep records of rooms around the
  empire: sources, mineral, owner, reservation, keeper lairs, invader
  cores, hostiles seen, path distance to each colony.
- `OutpostAssignProcess` scores every (colony, candidate room) pair by
  expected net energy per tick: income minus the upkeep of miners,
  haulers, reserver and road decay, using real path lengths. This is the
  old bot's return-on-investment idea. It attaches the best pairs within
  each colony's stage allowance and spawn capacity.
- It re-scores periodically and **shifts** an outpost to another colony
  when that colony is clearly better placed (a new colony closer by, the
  current one Threatened or Recovering, or out of spawn time). A margin
  prevents flip-flopping. A shift hands over the room; existing creeps
  finish their lives under the new colony.
- An outpost with repeated losses or negative return is dropped and
  re-tried later.
- A colony with no empire layer keeps and runs the outposts it has.

### 7.2 Contracts inside a colony

Carried over from the old bot's design: hauling is driven by contracts
rather than fixed hauler jobs.

- `HaulingProcess` builds the colony's **contract board** every few ticks
  by matching supply (source containers, dropped energy, tombstones,
  ruins, links, outposts) to demand (spawn and extensions as one pool,
  towers, upgrade and build sites, storage, terminal, labs).
- With a storage, supply routes to storage and storage routes to demand.
  Without one, supply routes directly to demand.
- Each contract has a resource, amount, from, to, priority and age.
  Haulers are matched to contracts by priority, then by travel time and
  capacity. Energy already on its way to a target is counted so targets
  are not over-served.
- The number and size of haulers follow measured throughput on the board
  (moving averages of trip time and volume), not a fixed count.

### 7.3 Cooperation between colonies

`ContractExchangeProcess` compares colonies each run and writes **exchange
contracts** into colony inboxes:

- **Energy and minerals:** from a colony above its surplus level to one
  below its need level. Sent by terminal when both have one. Otherwise by
  long-haul haulers when the rooms are close enough for it to pay.
- **Spawn help:** a strong colony spawns pioneers, builders or defenders
  for a new, Threatened or Recovering colony.
- **Defense help:** defenders from a neighbor when a colony cannot hold.

A colony accepts an exchange contract only when doing so keeps it above
its own safe levels. Colonies never depend on receiving one.

### 7.4 Expansion

`ExpansionProcess` picks rooms to claim when the account has a free room
slot and a colony at stage 3 or later can sponsor: score by sources,
mineral, layout space, distance from sponsors, outposts available, and
neighbors (owned or reserved rooms of other players lower the score;
hostile players lower it a lot). Chosen rooms are recorded as **planned
claims**, which matters for section 8. The sponsor claims and sends
pioneers until the new colony reaches stage 2.

### 7.5 Source Keeper rooms

Allowed from stage 4. `KeeperRoomProcess` runs one room: a keeper-killer
creep (self-healing) follows the lairs' respawn timers so each keeper dies
as it appears; miners and haulers work the sources and mineral and step
away from a lair about to spawn; containers and roads are built. Invader
raids in the room are avoided or fought depending on strength; a room with
an active invader stronghold is suspended. The room must pass the same
return-on-investment test as any outpost, including the killer's upkeep.

## 8. Conduct toward other players

Owner's rules, in their words: cooperative if others are cooperative;
slightly willing to share resources unless military intervention is made
to protect the room against peaceful harvesting; passive unless a player
has been hostile first, and then just defensive unless they are hostile in
a room the bot owns, claims or has planned for claiming.

### 8.1 Stances

Every player has a record with one stance:

- **Neutral** (default for everyone).
- **Cooperative**: earned, or set by the owner (`ally("name")`).
- **Hostile**: only ever the result of a hostile act by that player.

NPC Invaders and Source Keepers are outside this system and are always
fought.

### 8.2 What counts as a hostile act

Judged from the game's room event log and what the bot can see. Presence
alone never counts, whatever the creep's body, with the one exception of
staging.

- **Staging** (owner's rule, 2026-12-21). A Neutral player's combat creeps
  waiting in a room the bot owns: several creeps with several combat roles
  between them (attack, ranged attack, healing) that stay still or only
  circle a small area. Thresholds are tuning values (2 creeps, 2 roles,
  3 tiles, 25 ticks). A group walking through does not count. It does not
  apply to Cooperative players. One limit (owner, 2026-12-22): a player
  who was ever hostile keeps a lasting mark and, whatever their standing,
  may keep only a limited number of offensive parts waiting in an owned
  room (tuning value, 10); more counts as staging.

- Damaging, dismantling or attacking any of the bot's creeps or
  structures, in any room.
- Attacking or downgrading a controller the bot owns or has reserved.
- Using force against the bot's harvesting in a shared neutral room. This
  is the "military intervention against peaceful harvesting" case.
- Claiming or reserving a room that is on the bot's planned-claim list
  **after** the bot has marked it (its controller signed by the bot). *
- Nuking any room the bot owns. A nuke only reveals its launch room, so
  the player is taken from intel on that room's owner.
- **Inferred acts.** The event log can only be read in rooms the bot sees
  that tick, and a lone creep that is killed takes the bot's vision with
  it. So a creep of the bot's that dies unexpectedly (not of age) in a room
  where exactly one player had armed creeps counts against that player, at
  lower weight than a logged act. *

Each act adds weight to the player's record. Weight fades with time, so a
single incident is forgiven and repeat offenders stay Hostile for longer.
A Hostile player returns to Neutral when the weight has faded. By the
owner's rule one ordinary act (an attack on a creep) takes three times as
long to fade as cooperation takes to earn; the code derives one from the
other (2,000 and 6,000 ticks).

### 8.3 What the bot does

| | Neutral | Cooperative | Hostile |
|---|---|---|---|
| Their creeps passing through its rooms | Left alone | Left alone | Attacked inside its territory |
| Their harvesters in a shared neutral room | Coexist; take free sources, never attack | Coexist | Bot's creeps defend themselves, escorts added |
| Armed creeps in a room it owns | Watched, owner alerted, towers hold fire until a hostile act or staging * | Left alone | Fired on |
| Armed creeps in one of its outposts | Watched; civilians keep working and step away if approached | Left alone | Attacked |
| Resources | None sent | Small gifts from surplus, capped per player per day * | None |
| Rooms they own or reserve | Never entered with combat creeps, never chosen as outpost or claim | Same | Same: no attacks on their home rooms |

**Territory** means rooms the bot owns, rooms it has reserved or runs as
outposts, and rooms on its planned-claim list. Against a Hostile player the
bot is defensive everywhere and takes the offensive (hunting their creeps
with squads, destroying structures they placed) only inside its territory.
It never attacks outside its territory, and never attacks a player's own
rooms.

**Sharing.** The bot respects another player's claim or reservation made
before its own and looks elsewhere. Reserving a room stops everyone else
harvesting there, so it evicts without a shot. The bot therefore does not
reserve or take as an outpost a room where a non-Hostile player is already
harvesting; it scores that room as unavailable and picks another. * In a
Source Keeper room, which nobody can reserve, it works only sources and
the mineral that the other player is not using, and skips the room if none
are free. * The bot's ramparts are always private.

**Becoming Cooperative.** By the owner's command, by sending the bot
resources, or by a long period of peaceful contact *. A Cooperative player
who commits a hostile act becomes Hostile at once.

The bot signs its controllers with a short statement of these rules so
neighbors know what to expect.

Items marked * are the designer's calls, not the owner's words. See
section 13.

All of section 8 lives in `ConductProcess` and `src/conduct/`, with every
rule a named function covered by tests. Defense and squads ask conduct
"may I target this creep here?" and never decide for themselves.

## 9. Defense and running unattended

- `DefenseProcess` rates the threat in its room every few ticks from the
  attackers' real damage and healing versus towers and defenders.
- Towers focus fire by expected damage after healing, and keep an energy
  reserve for combat before any repair.
- Ramparts go over the spawn and towers from stage 2 (brought forward from
  stage 3 so a room is protected before it has a tower), and over storage,
  terminal and the controller's surroundings later. Their strength rises
  with the controller level.
- Defenders are spawned when towers cannot hold. Civilians retreat from a
  Threatened outpost and return when it is clear.
- Safe mode is used when a spawn, storage or terminal is about to fall and
  the defense is losing. It is never used for scouts or harmless visits.
  Only one room per shard can be in safe mode at a time, it needs a stored
  activation, has a long cooldown, and is blocked while the controller is
  under attack lockout. So it is an empire-level decision (the most
  valuable threatened colony gets it), and no colony's defense plan may
  assume it is available.
- If a colony is wiped but the controller survives, the stage system drops
  it to Bootstrap and neighbors send spawn help.
- `Game.notify` emails the owner, rate-limited, on: safe mode used, a
  colony lost or Recovering, a player turning Hostile, a process restarted
  after repeated crashes, sustained CPU bucket drain.

## 10. Reading what the bot is doing

Console commands, all read-only unless stated:

- `tree()`: every process, indented by parent, with status, CPU and one
  status line. `tree("W24S27")` shows one colony.
- `explain(x)`: x is a process label, room name, creep name or player
  name. Prints what it is doing, what it is waiting for, and the decisions
  that led there. Every process implements `explain()`; it is part of the
  base class contract and a process without one fails the tests.
- `why(creepName)`: the creep's task, who assigned it and the contract or
  request behind it.
- `players()`: stances, weights and the acts on record.
- `contracts("W24S27")`, `outposts()`, `stages()`: current tables.
- `ally("name")`, `unally("name")`, `forgive("name")`: owner overrides.
- `log.level("debug", "Hauling")`: raise detail for one kind of process.

Each process records its last few decisions with tick and reason in a
small ring buffer, which is what `explain` prints. Summary stats go to a
RawMemory segment each few ticks so an outside tool can read them later
through the official web API.

Example:

```
> explain("Mining B")
Mining B in W24S27: WAITING since tick 48211
  Needs: 1 Miner. Has: 0.
  Requested from Spawn at tick 48211, position 2 in queue.
  Ahead of it: Hauler (priority 80, chosen because 5 contracts are unserved).
```

## 11. Tooling, testing, deployment

- TypeScript in strict mode, bundled by Rollup into one `dist/main.js`
  with a source map. Typed against the community Screeps type
  definitions.
- **Unit tests** for everything that can be a pure function of a snapshot:
  scheduler order and shedding, stage calculation, contract matching,
  outpost scoring and shifting, every conduct rule, body building. Game
  globals are mocked.
- **Kernel tests**: a global reset mid-run rebuilds the same tree; a
  crashing process does not stop others; a colony runs with no empire
  processes.
- **Live runs** for whole-colony behavior, on the official server,
  watched through the console tools in section 10 and the web API.
- `npm run build`, `npm test`, `npm run deploy`. The exact commands belong
  to the build and deploy work stream.
- All tools are free and open source. No hosted services.
- One GitHub Actions workflow, `.github/workflows/deploy.yml`, added at the
  owner's request on 2026-12-21: on every change to `main` it runs the
  tests and uploads the build to the `colony` code branch. The repository
  is public, so it uses no paid run minutes. Nothing else runs in CI.

## 12. Build order

1. Kernel, scheduler and console tools, with tests. (Project setup, build
   and deploy come from the separate work stream.)
2. Core colony: stages 1 to 3 in one room, contracts, layout, towers. It
   goes onto the live room as soon as stage 1 and 2 work, taking over the
   existing spawn and adopting whatever structures are already placed
   (the room is hours old, so there are few). This step includes a minimal
   conduct gate so towers are safe from the first day: NPC invaders are
   fired on, players only after a logged hostile act in that room.
3. Conduct and defense: section 8 and 9 in full.
4. Growth: outposts and shifting, exchange between colonies, expansion,
   stages 4 and 5, Source Keeper rooms.

Each step gets its own implementation plan and ends with something the
owner can watch.

## 13. Calls made by the designer, for the owner to check

1. Towers hold fire on armed strangers in an owned room until a hostile
   act, while raising an alert. This follows "passive unless hostile
   first" strictly. It gives an attacker the first shot.
   **Owner's answer (2026-12-21): accepted, except for staging, which
   counts as a hostile act (section 8.2), and never for Cooperative
   players.**
2. Taking a room on the planned-claim list counts as hostile only after
   the bot has signed that room's controller. Before that, the bot yields
   and picks another room.
3. Gifts to Cooperative players are small, from surplus only, and capped.
   Exact amounts are tuning values.
4. A player can become Cooperative automatically through gifts or long
   peaceful contact, not only by the owner's command. **Owner: yes.**
5. Hostility fades with time rather than lasting forever. **Owner: yes,
   and it takes three times as long as cooperation takes to earn.**
6. The bot never attacks a Hostile player's own rooms, even in response to
   repeated attacks.
7. Stage boundaries in section 6, including that a colony can sponsor a
   new one from stage 3.
8. The bot does not reserve or settle a room where a non-Hostile player is
   already harvesting, and in Source Keeper rooms takes only what the other
   player is not using.
9. An unexplained death of one of the bot's creeps next to a single
   player's armed creeps counts as a hostile act at reduced weight.

## 14. Left to the builder

- Exact data shapes, tuning numbers and thresholds. The old bot's values
  are a starting point where one exists; its compiled bundle keeps its
  comments and constants readable (kept outside the repository because
  part of it is downloaded code). Examples: CPU shed at 55/75/95 %,
  contracts re-solved every 5 ticks, threat scan every 5, storage target
  300k and surplus 500k, 100k stored before expanding, outpost minimum
  return ratio 0.7, spawn budget 80 % of income.
- The room layout algorithm.
- Test framework and Game mock library.
- Path caching strategy and traffic handling between creeps.
