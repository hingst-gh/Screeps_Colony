# 0156: The surplus miner is the one with the least useful life

## What was seen

Tick 75792790: the five creeps of W29S22's old W27S23 crew went over to
W26S23 as intended (note 0154). One tick later W26S23, now with two
miners for that source, called the wrong one surplus: the miner
digging at the source with 696 ticks left was sent home to be taken
apart, and the one kept was 100 tiles away with 738. Two of the
haulers that went over had 8 and 152 ticks left and were turned for
home at once.

## Cause

Of two miners the one with fewer ticks left was surplus, wherever
each stood. And a creep went over to the other colony however little
life it had.

## What changed

- Of two miners at one source, the one kept has the most life left for
  digging there: its ticks left, less the walk for one that is not in
  the source's room yet (`OutpostsProcess.usefulLife`).
- A creep goes over only when it has life for the walk and a spell of
  work there (a hauler: one trip; a miner: the walk plus 400 ticks).
  Otherwise it stays, and its own colony places it or takes it apart
  at the spawn.

## Checks and limits

One new unit test with the live numbers; `test/outposts`: 61 passed.
The walk is taken from the colony's drop-off point, not from where the
creep stands. Not seen live.
