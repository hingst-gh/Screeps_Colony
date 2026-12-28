# 0190: Under threat, the spawn and extensions come before a tower that has its reserve

## What was seen

Fourth Sim Lab replay, on change 0189: the line held for the whole test, 5,000 ticks of boosted ranged squads, with no rampart and no building lost. Before, the first rampart fell after 2,700 ticks.

But the rampart still lost 1,200 to 1,900 a tick and would have fallen about 650 ticks later. The reasons were all energy inside the base, with 300,000 to 600,000 in storage:

- Only two of three masons were made, and when they died of age none replaced them. The spawns said "only worth making at full size: 301 of 3200 energy", later the same for haulers.
- Three of six towers sat at their 500 floor for most of the second half.

## Why

A tower under threat was served before everything else. That was written for a tower that shoots now and then. A tower that mends a wall draws energy every tick, so it was under its full mark every tick, and haulers took every load to towers. The extensions stood at 300 of 12,900. With no energy to spawn, haulers and masons that died were not replaced, and it got worse from there.

## What changed

- A tower under threat is served first only while it is under its fighting reserve (500, `TOWER_REPAIR_RESERVE`). Above that the spawn and extensions come first, then towers as in quiet times.
- A besieged room with more than 15,000 in storage keeps two more haulers than its sources ask for, not one: towers and masons draw on storage on top of what the sources give.

## Tests

`test/colony/Siege.test.ts`: "fills the spawn before a tower above its fighting reserve, and a tower below it first".
