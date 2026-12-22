# How the bot works

This guide is for the owner. It says what each part does, why it works that
way, and where to look when you want something changed. It is updated with
every pull request. The history of what each pull request added is in
[`changes/`](changes/), and the picture of what starts what is in
[process-workflow.md](process-workflow.md).

Current state: **kernel only**. The bot can run a tree of processes and
report on it. It does not yet spawn or direct creeps, so it is not fit to
activate on a live room.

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
| Colony process | `src/processes/colony/ColonyProcess.ts` | One per owned room. For now it only observes the room. | Everything a room does will hang under it, so one room is one branch. |
| Tuning | `src/config/Tuning.ts` | Every adjustable number, with a comment. | One file to edit when you want different behaviour. |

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
| Different CPU limits, aging, crash tolerance | `src/config/Tuning.ts` |
| A new behaviour | Add a process class under `src/processes/`, register it in `registerAll.ts`, and have its parent call `ensureChild` |
| What a process reports | Its `status()` and `explain()` methods |
| A new console command | `Explain.install` in `src/kernel/Explain.ts` |

## Known limits and ideas for later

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
