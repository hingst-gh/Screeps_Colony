# Change 1: the kernel

## What this adds

The foundation everything else is built on. After this change the bot can:

- keep a saved tree of processes and rebuild it after the game wipes
  working memory,
- run processes in order of importance and shed the less important ones
  when CPU is short,
- survive a process crashing, restart one that keeps crashing, and email
  you when it does,
- show you what is running with `tree()` and explain any process with
  `explain("name")`,
- wipe the old bot's Memory the first time it runs,
- start a Colony process for every room you own.

It does **not** yet spawn, harvest, build or defend. Do not activate this
build on the live room: your creeps would stop being replaced.

## Why it is built this way

- **Processes saved in Memory, objects rebuilt on demand.** The game can
  discard everything outside Memory at any tick. Saving only small records
  and rebuilding the rest makes that a non-event.
- **The kernel knows nothing about gameplay.** Order, CPU limits and crash
  handling are solved once. Every later feature is "just another process"
  and gets all three for free.
- **Scheduling rules are plain functions with no memory of their own.**
  They are easy to test and easy to reason about when you ask "why did
  that not run?".
- **`explain()` is mandatory.** A test fails if any process type cannot
  describe itself. This is what makes the operating-system style readable
  for you.
- **A restarted process keeps which room it is for.** Otherwise a colony
  that crashed three times would forget its room and never recover.

## How to see it working

```
tree()
Empire   sleeping 7   cpu 0.0   1 colony
└─ Colony W24S27   cpu 0.0   controller level 2, energy 300/550
Last tick 3: ran 1, skipped 0, crashed 0, cpu 0.0/60, bucket 10000

explain("Colony W24S27")
Colony W24S27  (pid 2, type colony, priority critical)
  Started by: Empire
  Last ran: tick 3 (1 ticks ago)
  Average CPU: 0.00
  What it is doing:
    Runs room W24S27.
    Controller level 2, spawn energy 300 of 550.
    This version only observes the room. It does not spawn or direct creeps yet.
```

This output is from the built file run against a stand-in for the game,
not from the live server.

## How it was checked

53 automated tests, all passing. They cover: rebuilding the same tree
after a reset with no duplicates; one crashing process not stopping
others; restart after 3 crashes with exactly one email; removing processes
whose type left the code; only critical work running at 99 % CPU; a
starved low-priority process eventually running; sleeping; wiping the old
bot's Memory; one colony per owned room; a colony running with no empire
process above it.

## Things you may want changed later

- The CPU limits (55 / 75 / 95 %), the 50-tick aging and the 3-crash
  restart are first guesses carried from your old bot. All are in
  `src/config/Tuning.ts`.
- See "Known limits and ideas for later" in
  [how-it-works.md](../how-it-works.md).

## What comes next

Change 2, the core colony: stages 1 and 2 (pioneers, then container mining
with haulers and contracts), spawning, building, upgrading and towers with
the minimal conduct gate. That is the first build fit to go live.
