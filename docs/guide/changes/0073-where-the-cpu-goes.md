# Change 73: where the CPU goes

## What it does

`cpu()` in the console now gives an account of the CPU
(`src/kernel/CpuAccount.ts`):

- the average CPU of a tick and the bucket;
- each colony: its processes plus its creeps carrying out their tasks;
- each kind of creep, in all and per creep;
- reading Memory (the game reads all of it from text on first touch
  every tick) and walking;
- how many more colonies like the present ones fit under the limit,
  keeping a fifth of it free (`CPU_KEEP_FREE`).

The kernel books each process run to the colony in its saved state
(`room`), or to "empire". The creep runner books each creep's task to
its colony and its role. Everything is averaged per tick in the heap.

## Why

The account's CPU limit is 60 (100 in Season 12) while the control
level allows more rooms than that may carry. Energy stops being the
bound on growth and CPU takes over. Before the bot can choose rooms and
remote sources by what they return per CPU, it has to know what a room
costs. `CpuAccount.roomFor(colonies)` is there for the expansion code to
ask; nothing asks it yet, so this change alters no behaviour.

## Test

`test/kernel/CpuAccount.test.ts`: per-tick averaging, the estimate of
further colonies, and the list by kind of creep.
