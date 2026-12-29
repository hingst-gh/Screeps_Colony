# 0229: A replacement is ordered early enough to wait its turn at the spawn

## What was seen

W26S23, ticks 75850200 to 75850275. Its three remote miners age together: they died at 75850215, 75850245 and 75850275. The one spawn (83% busy) started their replacements at 75850200, 75850230 and 75850260, one after the other, each 15 ticks before the old one died. The walk was not covered, and the sources stood idle 72, 86 and 111 ticks. It would repeat every life: about 270 source ticks per 1,500, some 2,700 energy.

A replacement was ordered early by the time to make it plus the walk plus 15 ticks. That assumes the spawn is free the moment the order is placed.

## What changed

Each tick the creeps that will be replaced are lined up by when their replacement falls due. Going down the line with the time the spawns are still held by what they are making, each replacement gets a turn; one whose turn comes later than its due time is ordered that much sooner, 150 ticks at most (`REPLACE_QUEUE_MAX_TICKS`). With two or three spawns the wait is shared between them.

For the three miners: the first is ordered sooner by what the spawn still has in hand, and the second and third by the same, since each also waits for the one before.

## What it costs

A creep ordered sooner overlaps its predecessor a little longer when the spawn turns out to be free after all: up to 150 ticks of one creep's life, for creeps whose turn really was late.

## Files

- `src/creeps/Lifecycle.ts`: `queue`
- `src/processes/colony/SpawnProcess.ts`: uses it when counting who is alive
- `src/config/Tuning.ts`: `REPLACE_QUEUE_MAX_TICKS`
- `test/mining/MiningPlan.test.ts`: one test; `test/colony/Economy.test.ts`: a longer run for a count that sat on its limit

Not yet seen live.
