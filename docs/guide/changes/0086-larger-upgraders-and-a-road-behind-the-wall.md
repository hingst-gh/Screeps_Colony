# 0086: Larger upgraders below level 8, and a road behind the rampart line

## What changed

Two leftovers from the comparison with public bots.

- **Standing upgraders grow past 15 WORK** when the spawn can pay for
  it: up to 30 WORK with two CARRY and two MOVE (`Bodies.upgrader`).
  At level 6 (2,300 energy) that is 21 WORK, at level 7 the full 30.
  Up to 1,700 energy the body is the old one. At level 8 the Upgrade
  process holds the body to 15 WORK, one CARRY, one MOVE, because the
  game takes only 15 energy a tick there.
- **A road on the tiles just behind the rampart line**, from level 4
  once storage stands (`RoadPlan.behindLine`, added as the last route
  in `BuildProcess.planRoads`). It is laid after every other planned
  road, a few sites at a time like the rest.

## Why

The upgrade budget is counted in WORK parts and divided by the parts on
one upgrader, so a larger body means fewer creeps for the same energy.
The account's CPU limit is 60 for all rooms together; each creep costs
CPU every tick whatever its size. The 15 WORK limit came from the level
8 rule and was applied at every level. The second MOVE keeps the walk
as slow as before and no slower; the second CARRY keeps the creep from
having to draw energy every single tick.

The road is what soldiers call interior lines: the defender, inside,
can move along the wall faster than the attacker can walk round it.
Defenders and the builders that mend ramparts reach any stretch at full
speed, also through swamp. Public bots that plan a rampart line (The
International, Overmind's bunker) lay such a road as part of the plan.

## Cost

A 30 WORK upgrader costs 3,200 energy against 1,600, for twice the
work: nothing extra per WORK part. One larger creep takes a spawn 102
ticks in one go.

The road costs 300 energy a tile on open ground (1,500 on swamp), once,
and next to nothing to keep. For a line of 23 tiles that is about 25
tiles.

## Settings (src/config/Tuning.ts)

`UPGRADER_WORK_MAX` 30, `UPGRADER_CAPPED_ENERGY` 1600,
`WALL_ROAD_FROM_LEVEL` 4.

## Not seen live yet

Both are in the table "Built ahead, not yet seen live".

## Could be better

- The body's size follows the spawn's capacity, not the budget. A room
  with a large spawn and little income still makes the large upgrader,
  which then stands idle part of the time.
- The road is not counted when the line is redrawn at another margin:
  the old road stays and a new one is laid.
