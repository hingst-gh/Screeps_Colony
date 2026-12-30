# 0231: The first upgrader goes ahead of builders, reservers and remote crews

## What was seen

W29S22, ticks 75856834 to 75857029. Its one standard upgrader died and the next was made 200 ticks later, then walked. The controller got about 300 points per 100 ticks instead of 2,100: about 4,000 points late.

The successor's wish stood at priority 40. Ahead of it were two miners, a guard and a hauler (rightly), and also remote crews, a builder and a reserver. An older rule raised the first upgrader to 47.5, but only once none was alive, and that is still below builders (50), reservers (49) and a remote miner whose haulers wait (52).

## What changed

When no standard upgrader still counts, the wish for the first one has priority 53 (`SPAWN_PRIORITY_FIRST_UPGRADER`). "Still counts" is the shared answer of change 0230: alive with more life left than its lead plus its wait at the spawn, or being made. So the rise begins when the successor falls due, not when the old one is dead.

Miners, haulers, guards, pioneers and scouts still come first. Further upgraders stay at 40.

## Files

- `src/processes/colony/UpgradeProcess.ts`, `src/config/Tuning.ts`
- `test/colony/Simulation.test.ts`: the wish rises to 53 when the only upgrader is within its lead (40 before the fix)
