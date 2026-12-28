# 0185: Squads must beat a shooter that backs off; remote crews counted at their real size

## A guard lost with its weapons unused

Live, W29S25, ticks 75816139 to 75816198. Two boosted Invaders: one that strikes, one with three RANGED_ATTACK and no ATTACK. The room sent one close fighter (2 TOUGH, 11 MOVE, 8 ATTACK, 1 HEAL, 1,460 energy), which the battle model had winning in 18 ticks. It killed the striker, was down to 5 of 11 MOVE, and the shooter stepped back to three tiles and shot it dead in 28 more shots. A second guard finished the job. Cost: the guard, and two sources undug for 351 and 574 ticks.

Replayed in the model with the same bodies: the fighter wins while the shooter walks up to it, and dies when the shooter backs off. The squad choice only played the first.

Change: where the enemy group has a creep that shoots and cannot strike, a squad with close fighters is played a second time against an enemy that backs off from a slowed fighter. If the squad loses creeps there, it is not chosen. For that pair the model now sends one guard with RANGED_ATTACK parts as well (1,770 energy at an 1,800 spawn).

Side effects in the tests: the healer group seen on December 26 now takes up to 2,850 energy to answer (2,360 before), and the boosted example needs an 1,800 spawn.

Not done: nothing changes how a guard fights once there (it killed the striker first, which cost its MOVE). The part order was left alone.

## Remote sources fell from 11 to 9

After changes 0177, 0181 and 0183 the colonies worked 9 remote sources, not 11. One was the far W29S25 source that only broke even, dropped on purpose. The other, W27S22, is 69 tiles from W26S23 and forecast at 1.7 from there, but W26S23 counted room for two crews only.

Cause: a crew was counted at the usual size, a miner and three haulers, 18% of the spawn's time. W26S23's two crews take 12% each, and its whole plan was 57% against the 70% allowed. A third crew fits.

Change: a crew is counted at the average of the crews the colony has (never under half the usual size, and at the usual size when it has none). Large crews, with four haulers and a reserver, count as large, so the fault change 0177 fixed does not come back. The 100-tick wait of change 0181 still applies.

Also: the cost of a crew in `explain("Outposts ROOM")` is rounded again.

## Tests

`test/combat/SquadPlan.test.ts`: "does not count on a close fighter alone against a creep that only shoots and can back off". `test/outposts/OutpostPlan.test.ts`: "counts a crew at what the colony's crews really take of the spawn's time".
