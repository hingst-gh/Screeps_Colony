# 0194: Slow creeps leave earlier before a nuke

## What was seen

In the Sim Lab's recording of a nuke landing, every creep got out of the room but one: an upgrader with 15 WORK, 1 CARRY and 1 MOVE. It started for the exit 300 ticks before the landing like the others, moved one tile every 8 to 10 ticks, and was still 19 tiles away when the nuke landed. It had 500 ticks of life left.

## What changed

Each creep starts for the room next door when the ticks left are fewer than a room's width at its own pace on plain ground, and never later than the 300 ticks all creeps had. For that upgrader it is 750 ticks; for a creep with one MOVE part for every two others it stays 300.

The cost is some hundred ticks of upgrading by one creep, once for each nuke.

## Tests

`test/defense/NukePlan.test.ts`: "starts a slow creep earlier: a room's width at its pace on plain ground".
