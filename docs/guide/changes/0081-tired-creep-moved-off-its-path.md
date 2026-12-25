# Change 81: a tired creep moved off its path does not walk back

Found by the bug hunt in the simulator, by comparing the new walking
with the game's own tick by tick.

## What went wrong

A loaded pioneer rests after every step. While it rested, the walking
code had not yet noted the tile it had just reached as passed. When
something else then moved the creep (the planner asks a creep off a
tile where a building site was just placed, change 65), the path still
pointed at that tile, one step away, and the creep walked straight back
onto the site. It was asked off again, walked back again, and the site
could not be built on until it happened to be finished on an off tick.
In the simulator this doubled the energy left lying by the sources.

## Fix

- `Mover.go` ticks off the tile a creep has reached even when the creep
  is tired (`Mover.passed`). Moved aside afterwards, it carries on along
  its path from the next tile.
- A new building site that creeps cannot walk over is known to path
  searches from the next tick (`RoomCosts.expire`, called by the Build
  process when it places one). Before, the room's cost map was up to 50
  ticks old, so paths kept running over the new site.

## Tested

`test/movement/Mover.test.ts`, "a tired creep moved off its path by
something else": fails on the old code (the creep returns to the tile
it was moved off, again and again), passes now. Full suite: 745 passed.
