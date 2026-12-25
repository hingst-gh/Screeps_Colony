# Change 89: exit tiles cost more on walks through several rooms

Found by the bug hunt on the live room's real terrain in the simulator
(12,000 ticks), after change 84: remote haulers, reservers and scouts
still bounced right after entering a room they only pass through.

## What went wrong

A hauler enters a room at 34,0, steps in to 34,1 and plans its way to
the room beyond. Two paths cost the same: 35,1 then 36,1, or 35,0 then
36,1. The second runs a step along the border over an exit tile. The
search is free to pick either, and when it picked the second the creep
stepped onto the exit tile, was carried back into the room it came
from, carried in again, and planned the same path again.

## Fix

On a walk through more than one room, every exit tile that can be
walked costs 30 (`MOVE_EDGE_COST`; a road tile costs 1, swamp for a
loaded creep 10). A path now touches an exit tile only to cross the
border. Walks inside one room already had the exit tiles closed
(change 67); rooms we cannot see get the same price from their terrain.

Code: `RoomCosts.of(room, "dear")`, used by `Mover.plan`.

## Tested

`test/movement/Mover.test.ts`, "a walk through a room, along one of its
borders": on the old code the creep is carried out and back 28 times;
now never. Full suite: 775 passed.
