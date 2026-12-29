# 0230: One answer to "does this creep still count"

## What was seen

After change 0229, six times in three rooms (W29S24 at 75851979 and 75852012, and five more by 75855379): a new miner finished, the spawn at once made another for the same source, and the first, with about 1,400 ticks left, stepped aside for it. About 850 energy each, 5,100 in all. Also 12 remote haulers were taken apart as surplus with 48 to 185 ticks left.

## Why

Change 0229 made the spawn stop counting an old creep sooner, by its wait at the spawn. The processes that count their own crew still used the plain lead:

- Mining counts the miners at a source and wishes for that many when they dig enough. With the successor made early, it counted old and new and wished for two. The spawn counted one and made a third.
- Outposts counts a source's haulers to find a surplus one. It counted the old hauler as well as its early successor, and with two aging together found one too many.

## What changed

The spawn process keeps each creep's wait where everyone reads it, and `Lifecycle.counts` adds it. The spawn, mining and the two hauler counts in Outposts all ask `Lifecycle.counts`, so they agree.

## Files

- `src/creeps/Lifecycle.ts`: `setWait`, `wait`, `forget`; `counts` adds the wait
- `src/processes/colony/SpawnProcess.ts`: stores the waits
- `src/processes/colony/OutpostsProcess.ts`: both hauler counts use `Lifecycle.counts`
- `src/config/Tuning.ts`: `REPLACE_WAIT_PRUNE_TICKS`
- `test/colony/Simulation.test.ts`: a miner whose successor waits gets one successor (two before the fix)
