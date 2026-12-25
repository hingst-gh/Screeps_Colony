# Change 56: a miner thrown away at every handover

Seen live in W29S22 at the 7:17 PM check on 2026-12-24: at one source
a 5 WORK miner was replaced about every 95 ticks, each with more than
1,200 ticks of life left. Four in a row, about 2,200 energy for
nothing.

## Cause

`Mining` asked the spawn for miners first and decided the handover
after. On the tick a new miner arrived, both still counted, so the
wish said 2. Then the older one stepped aside. `Spawn` runs before
`Mining` in a tick (it has the higher priority), so on the next tick it
read "2 wanted, 1 alive" and began another miner before `Mining` could
correct the wish to 1. That miner arrived, the next stepped aside, and
so on for as long as the spawn was free and full.

## Fix

The handover is decided first; the miner stepping aside is not counted
when the wish is made. The go-live thread found the cause by reading
the room's history.

## Test

`test/colony/Simulation.test.ts`, "asks for no more miners than remain
once one has stepped aside": on the tick of a handover the wish is
never for more miners than stay. It fails on the old code.
