# 0176: The guard squad chosen for an Invader is kept while the Invader only gets weaker

## Why

Seen live at tick 75803597 in W28S23: a guard had been fighting a boosted Invader for 102 ticks. The tick the Invader died, the home room made a second guard of 1 MOVE and 1 RANGED_ATTACK (200 energy) that had nothing left to do.

A squad choice is kept for `SQUAD_CHOICE_TICKS` (100) and then worked out anew. At that moment the Invader had a few hits left, so the cheapest squad that beats it was a tiny ranged creep, a different kind from the guard already there, and it was ordered.

## What changed

`GuardProcess`: a group that only got weaker than when its squad was chosen (no more creeps, no more fighting parts) keeps that choice for as long as it is seen. The 100 tick limit still applies to a group that looks unchanged, where working it out again gives the same answer anyway. A group that kills a guard is counted stronger, so it is judged anew as before.

## Tests

`test/defense/GuardLoss.test.ts`: "keeps the squad it chose while the Invader only gets weaker, however long the fight lasts". It checks the behaviour, but it also passed before the change: the simulator did not reach the re-pick that happened live. The fix rests on the reading of the code and the live trace.
