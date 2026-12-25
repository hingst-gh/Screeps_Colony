# Change 84: loaded haulers bouncing at the home border

Seen live on 2026-12-24 at 11:15 PM Central, after change 74: of 31
creeps watched over 142 ticks, four remote haulers flipped between
W29S23 and W29S22 for 20 to 45 ticks each, all at the same exit tile.
A tick-by-tick trace of one hauler showed it full of energy, not tired,
and alternating between the two exit tiles every tick.

## Cause

Two faults that needed each other.

1. **The path stopped at the border.** A walk to the room next door is
   searched with a limit of two rooms. The game counts a room toward
   that limit the first time the search looks at a tile in it, on the
   way or not. These haulers enter the room between through its east
   side, so the first thing the search looked at was the east room they
   had just left. That used up the second room. Home could no longer be
   opened, and the path ended on the exit tile toward home.
2. **Arrived at the end of such a path, the creep waited.** Carried
   over into the home room, it stood on the exit tile with a path whose
   last tile was the exit tile just behind it. The walking code read
   that as "the path's next tile is across the border, the game will
   carry me over" and gave no order. The game carried it back. On the
   far side the travel rule let it be carried home again. And so on.

Change 74 fixed the same waiting rule for paths that cross a border on
a slant, but still let a path that *ends* across the border count.

## Fix (`src/movement/Mover.ts`)

- For a walk to the room next door, the search is told by name that
  every other room is shut. The two-room limit can no longer be used up
  by the wrong neighbour. (This is the idea of the well-known Traveler
  library: search only the rooms on the route.)
- A path that ends on the exit tile across the border counts as "the
  game carries me over" only when the goal is in that room. Otherwise
  the creep searches again from where it stands, and a creep on an exit
  tile with nothing better steps into the room.

## Tested

`test/helpers/grid.ts` now counts rooms the way the game does (first
look, not "start room and goal room"), which is what hid this in the
tests. New test "a walk to the room next door, begun beside another
exit" fails on the old code and passes now. Full suite: 761 passed.

Live: the colony ran on the game's own walking (`walking("stock")`)
from 11:20 PM until this was deployed.
