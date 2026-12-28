# 0204: The CPU account by kind of process and by step

## What was seen

At the 10:17 PM check on December 27 the bot's own estimate said no fifth room fits: 43.5 to 47.4 CPU of 60, with a fifth of the limit kept free. GCL 5 is about four days off.

`cpu()` showed what each colony and each kind of creep costs, but not which process inside a colony the CPU goes to. The only figure per process was the cost of its last run in `tree()`, a single tick. From those: the outposts process about 8.4 over the four colonies, hauling 4.4, scouting 2.5.

## What changed

Nothing in how the bot plays. `cpu()` has two more blocks:

- **By kind of process, all colonies together.** The kernel books each run to the process type as well as to the colony. Kinds under 0.05 a tick are left out.
- **Steps timed inside the costly ones.** A process can time its own steps with `CpuAccount.laps(name)`. The outposts process does: bodies and counts, judging candidates, chosen sources with roads and reserving, wishes and sites, crew counts and lending, paving, directing creeps.

Both are moving averages per tick, in the heap, like the rest of the account.

## Why

To cut CPU before the fifth room, the cut has to go where the CPU is. The next change is made from these numbers, read live after a few hundred ticks.

## Files

- `src/kernel/CpuAccount.ts`: kinds "type" and "step", `laps()`, two blocks in `describe()`
- `src/kernel/Kernel.ts`: books each run to its process type
- `src/processes/colony/OutpostsProcess.ts`: seven laps
- `test/kernel/CpuAccount.test.ts`: one test
