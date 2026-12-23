# Change 26: creeps travelling between rooms no longer bounce on a border

## What was seen

The scout sent to a room two rooms away stepped back and forth across
one border every tick and never arrived. Nothing else could be chosen
for expansion until it had looked at that room.

## Cause

Since change 22 a creep going further than next door is told which room
to enter next. For the last leg it was given the goal itself, and the
game's path search was free to pick a way round through a third room.
The first step of that way left the room; there the route sent it back.

## What changed

The path search for travel is held to the room the creep is in and the
room it is entering (`maxRooms` in `CreepRunner`). Inside the goal room
it is held to that room. This covers scouts, claimers, settlers, guards
and reservers.

## Limits

- Found live by the go-live check; the simulator's simple movement
  cannot show it.
