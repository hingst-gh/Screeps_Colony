# 0137: With energy unused at home a remote source is wound down, not scrapped

## What was seen live (tick 75787634 to 75787746)
W26S21 held about 6,500 unused energy and gave up a remote source that
had paid 3.2 times its cost. Its crew was taken apart at once: three
haulers with 1,498, 1,346 and 998 ticks of life left and a miner with
792. W26S23 gave up a source paying 3.3 times the same way, and its
reserver stood at home with nothing to do.

## Why
The rule from note 0127 and 0129: with 8,000 unused energy in a room
without storage, one remote source is dropped and its crew is surplus at
once. That was written for a level 2 room drowning in energy. Taking
apart creeps that were just paid for gives back only part of their cost,
and the pile at home is a few hundred ticks of upgrading, not a reason to
lose a good source for a miner's life.

## What changed
- With 8,000 unused energy the source with the lowest return is wound
  down: no new miner, hauler or road hauler is ordered for it for 1,500
  ticks. The creeps it has keep working until they die of age.
- The number of sources wanted is no longer lowered for this, so the
  room's reserver and the source's place in the plan stay.
- Nobody is taken apart because energy lies unused. (A creep whose
  source really left the plan is still surplus after 1,000 ticks.)
- Still true: with 4,000 unused no further source is taken on.

## What to watch
- explain("Outposts ROOM") says which source is wound down and why.
- Whether the pile at home shrinks. If it does not, the cure is more
  upgrading at home, not fewer sources.
