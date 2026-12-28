# 0188: A safe tile for mending under fire, and towers heal during a fight

## What was seen

The Sim Lab replayed the level 8 matches on change 0187. It was worse: nothing mended the line at all, and repair energy fell from about 100,000 to 8,000 in a match. The recording shows why. Builders walked to the rampart under fire as told, stopped at the first tile within 3 of it, which was 3 from a shooter, were shot, stepped away, came back and were shot again. By tick 350 all six had lost their WORK and CARRY parts. They stayed alive, so they counted as six builders and none was replaced. The towers healed nobody, because towers only healed with no enemy in the room.

Change 0187 sent them there without saying where to stand. That was my fault.

## What changed

- **A tile of its own.** A builder mending a rampart under fire is given a tile: behind the rampart line, within 3 of the rampart, more than 3 from every armed enemy, on no building, and not another builder's. It walks there and mends from there only. If there is no such tile for the three lowest ramparts under fire, it does what it did before change 0187.
- **Towers heal in a fight.** A tower with nothing worth a shot heals the nearest hurt creep of ours, with an enemy present too, from energy above 500 (`TOWER_REPAIR_RESERVE`). A builder or defender that was shot gets its parts back.

## Not known yet

Whether the path to the tile passes a shooter's reach; whether six builders of 5 WORK are enough. A creep that has lost every WORK part still counts as a builder until it is healed. The Sim Lab is asked to replay.

## Tests

`test/colony/Siege.test.ts`: the mending test now checks the builder stands on its given tile. `test/defense/ThreatModel.test.ts`: "heals a hurt creep of ours when the enemy present is not worth a shot, from energy above the reserve".
