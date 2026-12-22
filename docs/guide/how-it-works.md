# How the bot works

This guide is for the owner. It says what each part does, why it works that
way, and where to look when you want something changed. It is updated with
every pull request. The history of what each pull request added is in
[`changes/`](changes/), and the picture of what starts what is in
[process-workflow.md](process-workflow.md).

Current state: **core colony**. The bot runs one owned room by itself:
it starts from a bare spawn with pioneers, moves to miners, haulers,
builders and upgraders, builds extensions, containers and towers, and
defends with towers. It handles any number of owned rooms the same way, but
it does not yet claim rooms, mine other rooms, or build storage, roads and
ramparts.

## The idea in one paragraph

The bot is built like a small operating system. Everything it does is a
**process**: a small piece of code with one job, such as "run room W24S27"
or "mine source B". A central **kernel** runs the processes each tick, most
important first, and stops starting new ones when CPU gets tight. Processes
start other processes, which forms a tree. You read the tree from the game
console with `tree()` and ask about any line with `explain("name")`.

## The parts

| Part | File | What it does | Why it is built this way |
|---|---|---|---|
| Entry point | `src/main.ts` | Builds the kernel once, then hands it every tick. | Screeps calls one function per tick; everything else hangs off it. |
| Kernel | `src/kernel/Kernel.ts` | Runs one tick: check Memory, make sure the root process exists, run processes in order, run the always-run work, tidy up. | One place controls order and safety, so no process can break the tick for the others. |
| Process | `src/kernel/Process.ts` | The base every process extends. Gives it `sleep`, `ensureChild`, `decide`, and requires `explain`. | Every process is written the same way, and none can be added without being able to explain itself. |
| Process table | `src/kernel/ProcessTable.ts` | The saved list of processes: who exists, who started whom, what each remembers. Kept in `Memory.kernel`. | The game can wipe everything except Memory at any moment. The table is what lets the bot carry on as if nothing happened. |
| Registry | `src/kernel/ProcessRegistry.ts`, `src/processes/registerAll.ts` | Maps a saved type name like `colony` to its class. | Needed to rebuild process objects from the saved table. |
| Scheduler | `src/kernel/Scheduler.ts` | Decides the run order and what gets skipped when CPU is short. | Keeps the important work alive under pressure. See "CPU" below. |
| Profiler | `src/kernel/Profiler.ts` | Tracks the average CPU cost of each process. | Lets the scheduler skip a process it can see will not fit. |
| Memory store | `src/kernel/MemoryStore.ts` | Wipes Memory when its layout version does not match, and cleans up dead creeps. | Reading data in an unknown layout is how bots corrupt themselves. Starting clean is safe because the bot can relearn everything from the world. |
| Logger | `src/kernel/Logger.ts` | Console messages with a level and a name tag; emails you about serious events. | You can turn up detail for one kind of process without noise from the rest. |
| Console tools | `src/kernel/Explain.ts` | `tree()`, `explain()`, `log.level()`. | This is how you read the bot without reading code. |
| Empire process | `src/processes/empire/EmpireProcess.ts` | Top of the tree. Keeps one Colony process per room you own. | Cross-room work will live here. Rooms are added and removed automatically. |
| Colony process | `src/processes/colony/ColonyProcess.ts` | One per owned room. Starts and keeps the room's processes (below) and adopts stray creeps in the room. | Everything a room does hangs under it, so one room is one branch that runs by itself. |
| Tuning | `src/config/Tuning.ts` | Every adjustable number, with a comment. | One file to edit when you want different behaviour. |

### The processes of one colony

All are in `src/processes/colony/`. Each name in the tree ends with the room.

| Process | What it does | Why it is built this way |
|---|---|---|
| Stage | Works out the colony's stage from what it has built. | Other processes read the stage to decide what to order. A damaged colony drops back and recovers by the same rules. |
| Spawn | Reads the standing wishes of the other processes ("keep 2 haulers alive") and makes whatever is most important and missing. | Processes never fight over the spawn. One place decides, and it can tell you the queue and the reasons. |
| Pioneers | Directs do-everything creeps that dig, carry, build and upgrade. Orders them only in stage 1 and in an emergency. One extra is ordered per 250 energy lying unused in the room. While the controller is level 1 they only fill the spawn and upgrade, because nothing useful can be built before level 2. | Pioneers need nothing else to exist, so they are how a colony starts and restarts. |
| Mining (one per source) | Keeps one miner on each source, as big as the room can build up to 6 WORK. Orders a successor when a bigger one becomes possible or the old one nears death, and has the old one step aside when the new one arrives. In stage 1 only sources with one or two digging tiles get a miner. | 5 WORK parts dig exactly what a source refills; the sixth is the margin (`MINING_OVERSHOOT`) so lost ticks leave nothing in the ground. |
| Hauling | Sizes the hauler fleet and gives each hauler a contract: take energy from here to there. Energy is collected only when a recipient needs it; haulers with nothing to move wait in the room's waiting area. | Miners never walk, so something must carry. Reservations stop two haulers chasing the same pile. |
| Build | Places construction sites (source containers, a controller container, extensions, towers) and directs builders. | Placement is separate from doing, so layouts can improve later without touching creeps. |
| Upgrade | Keeps the controller upgrading; adds upgraders when energy piles up unused. | Surplus becomes progress instead of sitting in containers. |
| Defense | Reads the event log for hostile acts, directs towers, uses safe mode as a last resort. | Asks the conduct rules before any shot. |

### Supporting parts

| Part | File | What it does |
|---|---|---|
| Creep runner | `src/creeps/CreepRunner.ts` | Carries out every creep's task each tick, after the processes. Runs even when CPU is too tight for the processes, so creeps keep working on their last orders. |
| Worker duties | `src/creeps/WorkerDuties.ts` | Gives a WORK-and-CARRY creep its next task: fetch energy if empty, else the first duty on its list with work to do. |
| Bodies | `src/creeps/Bodies.ts` | Body recipes for worker, miner, hauler, upgrader, scaled to the energy available. |
| Adoption | `src/creeps/Adoption.ts` | Gives a colony and a role to creeps the bot has no notes on, by their body. |
| Room view | `src/world/RoomView.ts` | One tick's shared view of a room, plus the reservation tallies. |
| Colony store | `src/colony/ColonyStore.ts` | The colony's section of Memory: stage, spawn wishes, threat level. |
| Spawn choice | `src/colony/SpawnChoice.ts` | The rule for what to spawn next and whether to wait for a bigger body. |
| Matcher | `src/hauling/Matcher.ts` | The rule for which pickup and which delivery a hauler takes. |
| Placement | `src/layout/Placement.ts` | Where extensions, towers and containers go. |
| Conduct | `src/conduct/Conduct.ts`, `HostileActs.ts` | Who may be fired on, and what counts as a hostile act. |
| Tower plan | `src/defense/TowerPlan.ts` | What each tower does this tick. |
| Stages | `src/config/Stages.ts` | The stage definitions. |

## Stages

| Stage | Entered when | What happens |
|---|---|---|
| 1 Bootstrap | a spawn and little else | Pioneers do everything: fill the spawn, build 5 extensions, upgrade to level 2. |
| 2 Foundation | level 2 and 550 spawn capacity (5 extensions) | One miner per source on a container, haulers, builders while there is building, upgraders fed from a container by the controller, towers at level 3. |
| 3 to 5 | storage, terminal, level 8 | Recognised, but they behave as stage 2 until their features are built. |

Type `stages()` to see each colony's stage.

## How creeps get work

1. A process decides and writes a **task** into the creep's memory: what to
   do, to which object, who ordered it and why.
2. After all processes have run, the creep runner performs every task.
3. When a task is finished, or its target is gone, the task is deleted and
   the creep's process gives it a new one on its next run.

`why("creepName")` prints the task, who gave it and the reason.

## How spawning is decided

Each process leaves a standing wish with a priority. The spawn serves the
most important unfilled wish:

| Priority | Wish | When |
|---|---|---|
| 100 | 1 pioneer | Emergency: no creep alive can carry energy to the spawn |
| 90 | first hauler | Stage 2 and no hauler alive |
| 80 | miner, one per source | Stage 2 |
| 70 | more haulers | Stage 2, sized to carry what the sources produce |
| 60 | pioneers | Stage 1 |
| 50 | builders | Stage 2, only while there are construction sites |
| 40 | upgraders | Stage 2: 1, plus 1 per 1,500 spare energy, up to 4 |

Wishes at 90 or above spawn at once with whatever energy there is. Others
wait until the room can afford the full-size body, for at most 150 ticks.
A creep close to dying of age no longer counts, so its replacement is
ordered early. How early is worked out per creep: the time to build it,
plus the walk to its work at its own speed, plus 15 ticks
(`src/creeps/Lifecycle.ts`). `explain("Spawn W24S27")` shows the queue.

## How other players are treated (minimal version)

- Everyone starts neutral. A neutral creep is never fired on, whatever it
  carries. Defense lists it as "watched".
- A player becomes hostile only through a logged act: attacking your
  creeps or structures, or attacking your controller. Being present is
  never an act. The automatic hit-back the game logs when your own creep
  strikes first does not count.
- A hostile player's creeps are fired on for 1,500 ticks after their
  latest act, then they are neutral again. You are emailed once when a
  player turns hostile.
- Invaders and Source Keepers are always fired on.
- `players()` lists who is hostile and why. `forgive("name")` resets one.

Cooperative players, gifts, territory rules and inferred acts from the
design are not built yet.

## CPU: what runs when things get tight

Each process has a priority: critical, high, normal or low.

- **Critical** always runs.
- **High** stops being started once 95 % of the tick's CPU limit is used.
- **Normal** stops at 75 %.
- **Low** stops at 55 %.

Three refinements:

- **Bucket.** When your saved CPU (the bucket) is under 1,000, all three
  limits are multiplied by 0.7. When it is 9,500 or more, low and normal
  get 15 points more room.
- **Prediction.** A process is skipped if its usual cost would push the
  tick over its limit, not only when the limit is already passed.
- **Aging.** A process that has waited more than 50 ticks is treated as
  one level more important, so nothing is squeezed out forever. Nothing is
  ever promoted to critical.

Inside a level, whoever has waited longest goes first.

## When something goes wrong

- **A process throws an error.** It is logged with the process's name. The
  other processes run normally. The process tries again on its next turn.
- **It fails 3 times in a row.** It is restarted: the processes it started
  are removed, what it had saved is discarded (except which room it is
  for), and you get one email.
- **A global reset.** The game discards all in-memory objects from time to
  time. The kernel rebuilds every process from the saved table on the next
  tick. Nothing should behave differently.
- **New code no longer has a process type that Memory mentions.** That
  process and its children are removed and a warning is logged.
- **Memory is from the old bot or an older layout.** It is wiped once and
  the tree starts fresh.

## Console commands

```
why("hauler_1234_1")           what one creep is doing, who told it, why
stages()                       each colony's stage and aim
players()                      who is hostile and what they did
forgive("name")                treat a player as neutral again
tree()                         everything running
tree("W24S27")                 only lines whose name contains this
explain("Colony W24S27")       what one process is doing and why
explain(2)                     the same, by process number
log.level("debug")             show more detail from everything
log.level("debug", "Colony")   more detail from names starting with "Colony"
log.level("info")              back to normal
```

Reading a tree line:

```
└─ Colony W24S27   cpu 0.2   controller level 2, energy 300/550
   name            avg cost  the process's own one-line status
```

Extra markers appear when relevant: `sleeping 7` (resting for 7 more
ticks), `WAITING for CPU x3` (skipped 3 ticks running), `CRASHED x2`.

## Where to change things

| You want | Edit |
|---|---|
| More or fewer creeps of a kind, spawn priorities, patience | `src/config/Tuning.ts` |
| A different order of jobs for pioneers or builders | the `DUTIES` list at the top of `PioneerProcess.ts` or `BuildProcess.ts` |
| Different body shapes | `src/creeps/Bodies.ts` |
| Different delivery priorities for haulers | the demand list in `HaulingProcess.ts` |
| Where structures are placed | `src/layout/Placement.ts` and `BuildProcess.ts` |
| What counts as a hostile act, or how long hostility lasts | `src/conduct/HostileActs.ts`, `HOSTILE_TICKS` in `Tuning.ts` |
| Stage boundaries | `src/config/Stages.ts` |
| Different CPU limits, aging, crash tolerance | `src/config/Tuning.ts` |
| A new behaviour | Add a process class under `src/processes/`, register it in `registerAll.ts`, and have its parent call `ensureChild` |
| What a process reports | Its `status()` and `explain()` methods |
| A new console command | `Explain.install` in `src/kernel/Explain.ts` |

## Known limits and ideas for later

Core colony:

- **No roads, ramparts, walls, storage or links are planned yet.** Creeps
  walk on bare ground, which wears swamp-heavy rooms down in speed.
- **Towers hold fire until attacked**, by your rule. An attacker gets the
  first shot, and a creep killed in one hit by an unseen attacker is not
  attributed to anyone yet.
- **Creeps do not flee** from hostiles and no defender creeps are spawned.
  Towers and safe mode are the whole defense for now.
- **A room with no spawn is not rebuilt.** The bot cannot yet place a
  spawn or send help from another colony.
- **Hauler count is an estimate** from straight-line distance, not from
  measured trips. It errs on the generous side. The design's measured
  throughput and a shared contract board come with storage.
- **Extension placement is a simple checkerboard around the first spawn.**
  It avoids sources, the controller and the mineral but knows nothing
  about exits or future roads.
- **A source with one or two digging spots is slow in stage 1.** It gets
  a miner straight away, but the spawn can only afford a 2-WORK miner
  (4 energy a tick) at first. A bigger one takes over each time the room
  can build one.
- **Idle haulers walk to a waiting area** 7 to 10 tiles from the spawn,
  chosen once per room to be clear of the sources and controller
  (`src/layout/Parking.ts`). Other idle creeps still stand where they
  stopped and can get in the way.
- **Upgraders use a slow, heavy body** once the controller container
  exists. If that container is destroyed they walk slowly to the sources.
- **The stage table is not yet the single switch the design describes.**
  Each process checks the stage itself.
- The simulator used in tests has simplified movement (no collisions, no
  fatigue), so real timings will be slower than the tests show.

Kernel:

- The recent-decision notes shown by `explain` are kept in working memory
  only, so they are empty right after a global reset. Saving them would
  cost Memory space; worth revisiting if resets hide useful history.
- CPU averages are also relearned after a reset, so prediction is blind
  for the first run of each process.
- Wiping Memory on a layout change is blunt. Once the bot holds valuable
  long-lived data (room plans, player records), layout changes should
  migrate that data instead of discarding it.
- A process restarted after 3 crashes will crash again if the cause is a
  bug in the code rather than bad saved data. It will then email at most
  once an hour.
- Aging uses a fixed 50 ticks for every process. Some slow jobs could
  tolerate far longer waits.
