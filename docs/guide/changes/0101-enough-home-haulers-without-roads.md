# 0101: Enough home haulers before the roads are built

## What was seen live
Tick 75763985 in W29S22, level 3: a source container full (2,000) with
2,032 more on the ground beside it, while the spawn held 4 energy and
the drop-off and the upgraders' container were empty. Two home haulers
lived and no more were wanted, so the spawn could not make the crews
that were queued behind them.

## Why
`HaulingProcess.haulersNeeded` took a round trip as twice the path. That
holds on roads. A loaded hauler has two CARRY to each MOVE: 1 tick a
tile on a road, 2 on plain ground, 10 in a swamp. Without roads the trip
is three times the path, so the count was a third too low just when a
room is young.

## What changed
- The way back is counted tile by tile from the real path, by road,
  plain or swamp. Measured again every 1,500 ticks (was 5,000), so the
  count comes down as roads are finished.
- A check on the estimate itself: while at least 1,000 energy lies on
  the ground, somebody needs energy and no hauler is free, one more
  hauler is kept, for 500 ticks after that was last seen
  (`HAULER_BACKLOG`, `HAULER_BACKLOG_TICKS`). The spawn's reason says so.
- Settlers and miners for a new colony are replaced ahead of the walk to
  that room (50 tiles a room), not ahead of a 25-tile walk. Seen live:
  W29S24 had one working settler while the next was still in the spawn.

## Checked, no change
Memory entries of dead creeps are not counted as crew anywhere; crews
are counted from living creeps, and the entries are swept by
`MemoryStore`.

## What to watch
Small young rooms now want more haulers (the test room went from about
4 to 6 with 300-energy haulers). If a stage 2 room's spawn is busy with
haulers while energy does not pile up, the estimate is too high.
